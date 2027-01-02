<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import { CAST_ROLES, type CastMember, type CastRole } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorld } from '../../composables/useWorld'
import { useWorkspaceStore } from '../../stores/workspace'

// The open book's cast (board AppWorld): each entry with its role in this book, how many entries
// are not in this book, and Edit cast. Shiro reads only this cast.
const { t } = useI18n()
const workspace = useWorkspaceStore()
const w = useWorld()

const castable = computed(() =>
  w.entries.value.filter((e) => ['character', 'group'].includes(e.kind)),
)
const members = computed(() => workspace.cast)
const notIn = computed(
  () => castable.value.filter((e) => !members.value.some((m) => m.entry === e.name)).length,
)
const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
/** The shortest alias reads like the board ("Mara"); entries without one keep their name. */
const short = (name: string) => {
  const e = w.world.value?.find(name)
  const alias = e?.aliases
    .filter((a) => a.length < name.length)
    .sort((a, b) => a.length - b.length)[0]
  return alias ?? name
}

const editing = ref(false)
const draft = ref<Record<string, CastRole | 'out'>>({})
watch(editing, (o) => {
  if (!o) return
  draft.value = Object.fromEntries(
    castable.value.map((e) => [
      e.name,
      members.value.find((m) => m.entry === e.name)?.role ?? 'out',
    ]),
  )
})
async function save() {
  const list: CastMember[] = Object.entries(draft.value)
    .filter(([, r]) => r !== 'out')
    .map(([entry, role]) => ({ entry, role: role as CastRole }))
  list.sort((a, b) => CAST_ROLES.indexOf(a.role) - CAST_ROLES.indexOf(b.role))
  await workspace.setCast(list)
  editing.value = false
}
function open(name: string) {
  const e = w.world.value?.find(name)
  if (e) w.openEntry(e.id)
}
</script>

<template>
  <section
    class="cast"
    :aria-label="t('world.cast.title', { book: workspace.vault?.project.title })"
  >
    <header>
      <h2 class="t-section-title">
        {{ t('world.cast.title', { book: workspace.vault?.project.title }) }}
      </h2>
      <span class="more">{{ t('world.cast.more', { n: notIn }, notIn) }}</span>
      <button type="button" class="edit tap-tall" @click="editing = true">
        {{ t('world.cast.edit') }}
      </button>
    </header>
    <p v-if="!members.length" class="none">{{ t('world.cast.none') }}</p>
    <ul v-else>
      <li v-for="m in members" :key="m.entry">
        <button type="button" @click="open(m.entry)">
          <span class="ini" aria-hidden="true">{{ initials(m.entry) }}</span>
          <span class="who">
            <b>{{ short(m.entry) }}</b>
            <small>{{ t(`world.cast.roles.${m.role}`) }}</small>
          </span>
        </button>
      </li>
    </ul>
    <DialogRoot v-model:open="editing">
      <DialogPortal>
        <DialogOverlay class="shiro-overlay" />
        <DialogContent class="shiro-dialog" :aria-describedby="undefined">
          <DialogTitle class="shiro-dialog-title">{{ t('world.cast.edit') }}</DialogTitle>
          <form @submit.prevent="save">
            <label v-for="e in castable" :key="e.id" class="pick">
              <span>{{ e.name }}</span>
              <ShiroSelect v-model="draft[e.name]" :name="e.name">
                <option value="out">{{ t('world.cast.notIn') }}</option>
                <option v-for="r in CAST_ROLES" :key="r" :value="r">
                  {{ t(`world.cast.roles.${r}`) }}
                </option>
              </ShiroSelect>
            </label>
            <div class="shiro-dialog-actions">
              <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
              <button type="submit" class="shiro-button primary">{{ t('world.cast.save') }}</button>
            </div>
          </form>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
  </section>
</template>

<style scoped>
.cast {
  width: 100%;
  max-width: 660px;
  padding: 14px 16px;
  border-radius: var(--radius-card);
  background: var(--paper-raised);
  box-shadow: var(--shadow-card);
}
header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 12px;
}
h2 {
  margin: 0;
  /* On a phone the heading keeps a line to itself, the count and Edit under it. */
  flex: 1 1 220px;
}
.more {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.edit {
  border: 0;
  padding: 2px 8px;
  border-radius: var(--radius-md);
  background: transparent;
  font: var(--type-ui-body);
  font-weight: 500;
  color: var(--ink);
}
.edit:hover {
  background: var(--hover);
}
ul {
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px 22px;
}
li button {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 0;
  padding: 2px 4px;
  margin-left: -4px;
  border-radius: var(--radius-md);
  background: transparent;
  text-align: left;
}
li button:hover {
  background: var(--hover);
}
.ini {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--sheet-sunken);
  font: var(--type-ui-caption);
  line-height: 1;
  color: var(--ink-muted);
}
.who {
  display: flex;
  flex-direction: column;
}
.who b {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.who small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.none {
  margin: 8px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.pick {
  display: grid;
  grid-template-columns: 1fr 200px;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
  font: var(--type-ui-body);
}
</style>
