<script setup lang="ts">
import { langOf } from '@shiro/core'
import {
  archetypesOf,
  answerList,
  inverseOf,
  setupOf,
  tropesFor,
  withBase,
  type Entry,
  type EntryTemplate,
} from '@shiro/core'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useArchetype } from '../../composables/useArchetype'
import { useWorld } from '../../composables/useWorld'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'

/**
 * Where an entry comes from (docs/world, "A new entry"), under its name: the sentence the book was
 * made with, said of this entry. "A lead of Sugar Rush, grumpy, love interest of Nell, in a fake
 * dating romance." The archetype and the person are menus: another archetype of the same base
 * changes the prompts of the fields still empty, never what is written; another person moves the
 * relation the template made. Shown on an entry a template made.
 */
const props = defineProps<{ entry: Entry; template: EntryTemplate; readOnly?: boolean }>()
const { t } = useI18n()
const w = useWorld()
const workspace = useWorkspaceStore()
const templates = useTemplatesStore()

const language = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() =>
  langOf(workspace.vault?.project.language),
)
const lower = (s: string) => s.toLocaleLowerCase(language.value)
const book = computed(() => workspace.vault?.project.title ?? '')
const role = computed(() => workspace.cast.find((m) => m.entry === props.entry.name)?.role ?? null)

/** Its base's archetypes, when it has some: the menu's choices. */
const full = computed(() => withBase(props.template, templates.entries))
const siblings = computed(() =>
  props.template.archetype || props.template.base
    ? archetypesOf(props.template, templates.entries)
    : [],
)
const archetype = computed(() => props.template.archetype ?? null)

/**
 * The relations its template's label names, grouped: "fooled by Nell and Theo". A label that reads
 * the same both ways ("love interest of") counts too when the other one holds it, as the map draws
 * one line for both.
 */
const relationLabel = computed(() => full.value.relation?.label ?? null)
const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase()
const own = computed(() =>
  relationLabel.value
    ? props.entry.relations.filter((r) => same(r.kind, relationLabel.value!)).map((r) => r.to)
    : [],
)
const related = computed(() => {
  const label = relationLabel.value
  if (!label) return []
  const both = same(inverseOf(null, label) ?? '', label)
  const back = both
    ? w.entries.value
        .filter((e) => e.id !== props.entry.id)
        .filter((e) => e.relations.some((r) => r.to === props.entry.name && same(r.kind, label)))
        .map((e) => e.name)
    : []
  return [...new Set([...own.value, ...back])]
})
const people = computed(() =>
  new Intl.ListFormat(language.value, { type: 'conjunction' }).format(related.value),
)
/** Whom the relation can move to: the book's cast, never the entry itself. */
const cast = computed(() => {
  const names = workspace.cast.map((m) => m.entry).filter((n) => n !== props.entry.name)
  return names.length
    ? names
    : w.entries.value
        .filter((e) => e.kind === 'character' && e.id !== props.entry.id)
        .map((e) => e.name)
})

/** The tropes the book was set up with, by name, and its genre's word. */
const tropes = computed(() => {
  const v = workspace.vault
  const ids = answerList(setupOf(v?.project ?? {})?.answers.tropes)
  if (!v || !ids.length || !v.project.genre) return ''
  const all = tropesFor(v.project.genre, language.value)
  const names = ids.flatMap((id) => all.find((x) => x.id === id)?.label ?? [])
  return names.length
    ? new Intl.ListFormat(language.value, { type: 'conjunction' }).format(names.map(lower))
    : ''
})
const genre = computed(() => {
  const g = workspace.vault?.project.genre
  return g ? lower(t(`book.genres.${g}`)) : ''
})

/** Which sentence: a, r and t for the archetype, the relation and the tropes it says. */
const shape = computed(
  () =>
    [archetype.value ? 'a' : '', related.value.length ? 'r' : '', tropes.value ? 't' : ''].join(
      '',
    ) || 'base',
)
const whoKey = computed(() =>
  role.value ? `world.origin.who.${role.value}` : 'world.origin.who.none',
)

const moveTo = useArchetype()
async function toArchetype(id: string) {
  const to = siblings.value.find((x) => x.id === id)
  if (to) await moveTo(props.entry, to)
}
async function toPerson(from: string, name: string) {
  if (from === name) return
  const raw = Array.isArray(props.entry.data.relations) ? props.entry.data.relations : []
  const relations = raw.map((r) => {
    const o = (r ?? {}) as Record<string, unknown>
    const to = typeof o.to === 'string' ? o.to.replace(/^\[\[|\]\]$/g, '') : ''
    return to === from &&
      String(o.kind).toLocaleLowerCase() === relationLabel.value?.toLocaleLowerCase()
      ? { ...o, to: `[[${name}]]` }
      : r
  })
  await w.update(props.entry.id, { relations })
}
</script>

<template>
  <p class="origin" data-testid="entry-origin">
    <i18n-t :keypath="`world.origin.sentence.${shape}`" tag="span" scope="global">
      <template #who>
        <i18n-t :keypath="whoKey" tag="span" scope="global">
          <template #book
            ><span class="book">{{ book }}</span></template
          >
          <template #template>{{ template.name }}</template>
        </i18n-t>
      </template>
      <template #archetype>
        <DropdownMenuRoot v-if="siblings.length > 1 && !readOnly">
          <DropdownMenuTrigger
            class="pick"
            :aria-label="t('world.origin.archetype', { name: archetype })"
            data-testid="entry-origin-archetype"
            >{{ lower(archetype ?? '') }}</DropdownMenuTrigger
          >
          <DropdownMenuPortal>
            <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
              <DropdownMenuRadioGroup
                :model-value="template.id"
                @update:model-value="(id) => toArchetype(String(id))"
              >
                <DropdownMenuRadioItem
                  v-for="x in siblings"
                  :key="x.id"
                  :value="x.id"
                  class="shiro-menu-item"
                  >{{ x.archetype ?? x.name }}</DropdownMenuRadioItem
                >
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
        <span v-else>{{ lower(archetype ?? '') }}</span>
      </template>
      <template #relation>
        <i18n-t keypath="world.origin.relation" tag="span" scope="global">
          <template #label>{{ relationLabel }}</template>
          <template #people>
            <DropdownMenuRoot
              v-if="related.length === 1 && own.length === 1 && cast.length > 1 && !readOnly"
            >
              <DropdownMenuTrigger
                class="pick"
                :aria-label="t('world.origin.person', { name: related[0] })"
                data-testid="entry-origin-person"
                >{{ related[0] }}</DropdownMenuTrigger
              >
              <DropdownMenuPortal>
                <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
                  <DropdownMenuRadioGroup
                    :model-value="related[0]"
                    @update:model-value="(n) => toPerson(related[0]!, String(n))"
                  >
                    <DropdownMenuRadioItem
                      v-for="n in cast"
                      :key="n"
                      :value="n"
                      class="shiro-menu-item"
                      >{{ n }}</DropdownMenuRadioItem
                    >
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenuRoot>
            <span v-else>{{ people }}</span>
          </template>
        </i18n-t>
      </template>
      <template #tropes>{{ tropes }}</template>
      <template #genre>{{ genre }}</template>
    </i18n-t>
  </p>
</template>

<style scoped>
.origin {
  margin: 0;
  max-width: 62ch;
  font: var(--type-synopsis);
  color: var(--ink-muted);
}
.pick {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-decoration-thickness: 1.5px;
  text-underline-offset: 4px;
  cursor: pointer;
}
.pick:hover,
.pick[data-state='open'] {
  text-decoration-color: var(--vermilion);
}
.pick:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
  border-radius: 2px;
}
</style>
