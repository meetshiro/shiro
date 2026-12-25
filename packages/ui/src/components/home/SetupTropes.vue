<script setup lang="ts">
import { answerList, type TemplateChoice, type TemplateQuestion } from '@shiro/core'
import { Plus, TriangleAlert } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

/**
 * A book template's tropes on its setup screen: grouped by what they bring (tension, closeness, a deal or a
 * secret, the past). Under the picks: what readers expect of each, the picks that fight each other
 * and why, and the tropes that go well with them, one click from being added.
 */
const props = defineProps<{ q: TemplateQuestion }>()
const answers = defineModel<Record<string, string>>('answers', { required: true })
const { t, te } = useI18n()

const GROUPS = ['tension', 'closeness', 'secret', 'past']
const groups = computed(() => {
  const by = new Map<string, TemplateChoice[]>()
  for (const c of props.q.choices) {
    const g = c.group && GROUPS.includes(c.group) ? c.group : 'other'
    by.set(g, [...(by.get(g) ?? []), c])
  }
  return [...GROUPS, 'other'].filter((g) => by.has(g)).map((g) => ({ id: g, choices: by.get(g)! }))
})
const groupName = (g: string) =>
  te(`home.create.setup.groups.${g}`) ? t(`home.create.setup.groups.${g}`) : ''

const on = computed(() => answerList(answers.value[props.q.id]))
const picked = computed(() => props.q.choices.filter((c) => on.value.includes(c.id)))
const label = (id: string) => props.q.choices.find((c) => c.id === id)?.label ?? id

function toggle(id: string) {
  const now = on.value.includes(id) ? on.value.filter((x) => x !== id) : [...on.value, id]
  answers.value = { ...answers.value, [props.q.id]: now.join(',') }
}

/** Two picks that fight, said once, whichever of the two names the other. */
const clashes = computed(() => {
  const out: { key: string; a: string; b: string; why: string }[] = []
  for (const c of picked.value)
    for (const x of c.clashes ?? [])
      if (on.value.includes(x.with)) {
        const key = [c.id, x.with].sort().join('+')
        if (!out.some((o) => o.key === key))
          out.push({ key, a: c.label, b: label(x.with), why: x.why })
      }
  return out
})
const fights = (a: string, b: string) => {
  const ca = props.q.choices.find((c) => c.id === a)
  const cb = props.q.choices.find((c) => c.id === b)
  return !!ca?.clashes?.some((x) => x.with === b) || !!cb?.clashes?.some((x) => x.with === a)
}
/** What goes well with the picks: the most named first, none that fights a pick. */
const pairs = computed(() => {
  const count = new Map<string, number>()
  for (const c of picked.value)
    for (const p of c.pairs ?? [])
      if (!on.value.includes(p) && !on.value.some((x) => fights(x, p)))
        count.set(p, (count.get(p) ?? 0) + 1)
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id]) => ({ id, label: label(id) }))
})
</script>

<template>
  <div class="tropes" data-testid="setup-tropes">
    <div v-for="g in groups" :key="g.id" class="group" :data-group="g.id">
      <p v-if="groupName(g.id)" :id="`trope-group-${g.id}`" class="group-name">
        {{ groupName(g.id) }}
      </p>
      <div class="chips" role="group" :aria-labelledby="`trope-group-${g.id}`">
        <button
          v-for="c in g.choices"
          :key="c.id"
          type="button"
          class="chip"
          :aria-pressed="on.includes(c.id)"
          :title="c.description"
          :data-testid="`setup-trope-${c.id}`"
          @click="toggle(c.id)"
        >
          {{ c.label }}
        </button>
      </div>
    </div>

    <ul v-if="clashes.length" class="clashes" data-testid="setup-clashes">
      <li v-for="c in clashes" :key="c.key">
        <TriangleAlert :size="14" :stroke-width="1.8" aria-hidden="true" />
        <span
          ><b>{{ c.a }} · {{ c.b }}</b> {{ c.why }}</span
        >
      </li>
    </ul>

    <ul v-if="picked.length" class="picked">
      <li v-for="c in picked" :key="c.id">
        <span class="picked-name">{{ c.label }}</span>
        <span v-if="c.expect"
          ><b>{{ t('home.create.setup.expect') }}</b> {{ c.expect }}</span
        >
        <span v-if="c.fresh"
          ><b>{{ t('home.create.setup.fresh') }}</b> {{ c.fresh }}</span
        >
      </li>
    </ul>

    <div v-if="pairs.length" class="pairs" data-testid="setup-pairs">
      <span class="pairs-label">{{ t('home.create.setup.goesWell') }}</span>
      <button
        v-for="p in pairs"
        :key="p.id"
        type="button"
        class="pair"
        :data-testid="`setup-pair-${p.id}`"
        @click="toggle(p.id)"
      >
        <Plus :size="12" :stroke-width="2" aria-hidden="true" />{{ p.label }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.tropes {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.group {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.group-name {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.chip {
  border: 1px solid var(--line-strong);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  padding: 5px 12px;
  border-radius: var(--radius-pill);
  cursor: pointer;
}
.chip:hover {
  background: var(--sheet-sunken);
}
.chip[aria-pressed='true'] {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--sheet);
}
.clashes {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.clashes li {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--label-ochre) 14%, var(--sheet));
  font: var(--type-ui-meta);
  color: var(--ink);
}
.clashes svg {
  flex: none;
  margin-top: 3px;
  color: var(--label-ochre);
}
.picked {
  list-style: none;
  margin: 0;
  padding: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  background: var(--sheet-sunken);
  border-radius: var(--radius-card);
}
.picked li {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.picked-name {
  font: var(--type-ui-body);
  color: var(--ink);
}
.picked b {
  color: var(--ink);
  font-weight: 500;
}
.pairs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.pairs-label {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.pair {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px dashed var(--line-strong);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  padding: 3px 10px;
  border-radius: var(--radius-pill);
  cursor: pointer;
}
.pair:hover {
  color: var(--ink);
  border-color: var(--ink-muted);
}
</style>
