<script setup lang="ts">
import { peopleOf, peopleText, type SetupPerson, type SetupQuestion } from '@shiro/core'
import { Check, Plus } from 'lucide-vue-next'
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AiMark from '../base/AiMark.vue'

/**
 * A `people` question on a setup screen (docs/start-with-ai, "The steps Shiro writes"): the cast,
 * a card each. The writer's own first; one Shiro thinks the story needs comes dashed, says why, and
 * is kept like the others until the writer leaves it out. Each card's name, role and line edit in
 * place.
 */
defineProps<{ q: SetupQuestion; labelledby: string; testid: string }>()
const value = defineModel<string>({ required: true })
const { t } = useI18n()

const people = computed(() => peopleOf(value.value))
const ROLES: SetupPerson['role'][] = ['lead', 'supporting', 'mentioned']

/**
 * A card's name and line are kept as the field is left: on its change, and on its blur too, as the
 * screen leaves the field before it goes (Cmd+Enter, Escape), where WebKit may report no change.
 */
function edit(i: number, p: Partial<SetupPerson>) {
  const next = peopleText(people.value.map((x, k) => (k === i ? { ...x, ...p } : x)))
  if (next !== value.value) value.value = next
}
const cards = ref<HTMLElement>()
function add() {
  value.value = peopleText([...people.value, { name: '', role: 'supporting', line: '' }])
  void nextTick(() => {
    const names = cards.value?.querySelectorAll<HTMLInputElement>('.name')
    names?.[names.length - 1]?.focus()
  })
}
const initial = (p: SetupPerson) => p.name.trim().charAt(0).toUpperCase()
/** Arrows move along a card's roles, Home and End to the ends, as on any choice's cards. */
function arrows(e: KeyboardEvent) {
  const all = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role=radio]')]
  const i = all.indexOf(e.target as HTMLElement)
  const to =
    i < 0
      ? -1
      : e.key === 'ArrowDown' || e.key === 'ArrowRight'
        ? (i + 1) % all.length
        : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
          ? (i - 1 + all.length) % all.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? all.length - 1
              : -1
  if (to < 0) return
  e.preventDefault()
  all[to]?.focus()
}
</script>

<template>
  <div class="people" role="group" :aria-labelledby="labelledby" :data-testid="testid">
    <div ref="cards" class="cards">
      <article
        v-for="(p, i) in people"
        :key="i"
        class="card"
        :class="{ added: p.added, out: p.out }"
        :data-testid="`${testid}-card`"
      >
        <header class="head">
          <span class="initial" aria-hidden="true">{{ initial(p) }}</span>
          <span class="who">
            <input
              class="name"
              :value="p.name"
              :placeholder="t('start.people.name')"
              :aria-label="t('start.people.name')"
              :data-testid="`${testid}-name`"
              @change="edit(i, { name: ($event.target as HTMLInputElement).value })"
              @blur="edit(i, { name: ($event.target as HTMLInputElement).value })"
            />
            <span v-if="p.added" class="added-why">
              <AiMark :size="11" aria-hidden="true" />{{ t('start.people.added')
              }}<template v-if="p.why"> · {{ p.why }}</template>
            </span>
          </span>
          <button
            type="button"
            role="switch"
            class="keep"
            :aria-checked="!p.out"
            :aria-label="t('start.people.keep', { name: p.name || t('start.people.name') })"
            :data-testid="`${testid}-keep`"
            @click="edit(i, { out: !p.out || undefined })"
          >
            <Check v-if="!p.out" :size="14" :stroke-width="2.4" aria-hidden="true" />
          </button>
        </header>
        <div class="roles" role="radiogroup" :aria-label="t('start.people.role')" @keydown="arrows">
          <button
            v-for="r in ROLES"
            :key="r"
            type="button"
            role="radio"
            class="role"
            :aria-checked="p.role === r"
            @click="edit(i, { role: r })"
          >
            {{ t(`world.cast.roles.${r}`) }}
          </button>
        </div>
        <textarea
          class="line"
          rows="2"
          :value="p.line"
          :placeholder="t('start.people.line')"
          :aria-label="t('start.people.lineOf', { name: p.name || t('start.people.name') })"
          @change="edit(i, { line: ($event.target as HTMLTextAreaElement).value.trim() })"
          @blur="edit(i, { line: ($event.target as HTMLTextAreaElement).value.trim() })"
        />
      </article>
    </div>
    <button type="button" class="add" :data-testid="`${testid}-add`" @click="add">
      <Plus :size="13" :stroke-width="2" aria-hidden="true" />{{ t('start.people.add') }}
    </button>
  </div>
</template>

<style scoped>
.people {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: var(--space-2);
}
.card {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-card);
  background: var(--lift);
  transition: opacity var(--dur-fast) ease;
}
.card.added {
  border-style: dashed;
  border-color: color-mix(in srgb, var(--ai) 55%, transparent);
  background: color-mix(in srgb, var(--ai) 4%, var(--lift));
}
.card.out {
  opacity: 0.5;
}
.head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.initial {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--sheet-sunken);
  font: 500 17px/1 var(--font-serif);
  color: var(--ink-muted);
}
.who {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.name {
  width: 100%;
  border: 0;
  background: none;
  padding: 0;
  font: 500 19px/1.2 var(--font-serif);
  color: var(--ink);
  outline: none;
}
.name::placeholder {
  color: var(--ink-faint);
}
.added-why {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: var(--type-ui-meta);
  color: var(--ai);
}
.keep {
  flex: none;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 1px solid var(--line-strong);
  background: none;
  color: var(--sheet);
  cursor: pointer;
}
.keep[aria-checked='true'] {
  background: var(--ink);
  border-color: var(--ink);
}
.roles {
  display: inline-flex;
  align-self: flex-start;
  padding: 2px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.role {
  padding: 2px 10px;
  border: 0;
  border-radius: calc(var(--radius-md) - 2px);
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  cursor: pointer;
}
.role[aria-checked='true'] {
  background: var(--lift);
  color: var(--ink);
  box-shadow: var(--shadow-sm, 0 1px 2px rgba(0, 0, 0, 0.12));
}
.line {
  width: 100%;
  border: 0;
  padding: 0;
  resize: none;
  background: none;
  font: var(--type-synopsis);
  font-style: normal;
  color: var(--ink);
  outline: none;
}
.line::placeholder {
  color: var(--ink-faint);
}
.add {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 12px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-pill);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  cursor: pointer;
}
.add:hover {
  color: var(--ink);
}
</style>
