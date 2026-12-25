<script setup lang="ts">
import { sparkLine, type BookTemplate, type TemplateQuestion } from '@shiro/core'
import { Sparkles } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SetupField from './SetupField.vue'

/**
 * A book template's two leads side by side on its setup screen: each one's name, archetype, wound
 * and the lie it taught them, with wounds to borrow for the archetype picked (each with its lie), and
 * between them a line on why the pair sparks.
 */
const props = defineProps<{ template: BookTemplate }>()
const answers = defineModel<Record<string, string>>('answers', { required: true })
const { t } = useI18n()

const q = (id: string): TemplateQuestion | undefined => props.template.ask.find((x) => x.id === id)
const leads = computed(() =>
  props.template.extras.leads.map((id) => ({
    id,
    name: q(id),
    type: q(`${id}-type`),
    wound: q(`${id}-wound`),
    lie: q(`${id}-lie`),
  })),
)
const value = (x: TemplateQuestion | undefined) =>
  x ? (answers.value[x.id] ?? x.default ?? '') : ''
function set(x: TemplateQuestion | undefined, v: string) {
  if (x) answers.value = { ...answers.value, [x.id]: v }
}
/** A borrowed wound fills the wound and its lie at once. */
function borrow(lead: (typeof leads.value)[number], w: { wound: string; lie: string }) {
  answers.value = {
    ...answers.value,
    ...(lead.wound ? { [lead.wound.id]: w.wound } : {}),
    ...(lead.lie ? { [lead.lie.id]: w.lie } : {}),
  }
}
const kindOf = (lead: (typeof leads.value)[number]) => value(lead.type)
const ideas = (lead: (typeof leads.value)[number]) =>
  props.template.extras.archetypes[kindOf(lead)]?.wounds ?? []
const choice = (lead: (typeof leads.value)[number]) =>
  lead.type?.choices.find((c) => c.id === kindOf(lead))
/**
 * A lead's name, else its role ("Lead one"): never its placeholder, an example
 * (docs/templates/README.md, “Setup screens”).
 */
const nameOf = (lead: (typeof leads.value)[number]) => {
  const named = value(lead.name).trim()
  if (named) return named
  const role = lead.name?.called ?? ''
  return role ? role.charAt(0).toLocaleUpperCase() + role.slice(1) : (lead.name?.question ?? '')
}

const spark = computed(() => {
  const [a, b] = leads.value
  if (!a || !b) return null
  const s = sparkLine(props.template.extras, kindOf(a), kindOf(b))
  if (!s) return null
  if ('line' in s) return s.line
  return [s.a && `${nameOf(a)} ${s.a}.`, s.b && `${nameOf(b)} ${s.b}.`].filter(Boolean).join(' ')
})
</script>

<template>
  <div class="leads" data-testid="setup-leads">
    <div v-for="l in leads" :key="l.id" class="lead" :data-lead="l.id">
      <template v-if="l.name">
        <label class="q-label" :for="`setup-q-${l.name.id}`">{{ l.name.question }}</label>
        <SetupField
          :id="`setup-q-${l.name.id}`"
          :model-value="value(l.name)"
          :placeholder="l.name.placeholder"
          :name="true"
          :testid="`setup-${l.name.id}`"
          @update:model-value="set(l.name, $event)"
        />
      </template>
      <template v-if="l.type">
        <p :id="`setup-q-${l.type.id}-label`" class="q-label">{{ l.type.question }}</p>
        <div class="kinds" role="radiogroup" :aria-labelledby="`setup-q-${l.type.id}-label`">
          <button
            v-for="c in l.type.choices"
            :key="c.id"
            type="button"
            role="radio"
            class="kind"
            :aria-checked="value(l.type) === c.id"
            :data-testid="`setup-${l.type.id}-${c.id}`"
            @click="set(l.type, c.id)"
          >
            {{ c.label }}
          </button>
        </div>
        <p v-if="choice(l)?.description" class="kind-line">{{ choice(l)!.description }}</p>
      </template>
      <template v-if="l.wound">
        <label class="q-label" :for="`setup-q-${l.wound.id}`">{{ l.wound.question }}</label>
        <SetupField
          :id="`setup-q-${l.wound.id}`"
          :model-value="value(l.wound)"
          :placeholder="l.wound.placeholder"
          :multiline="true"
          :testid="`setup-${l.wound.id}`"
          @update:model-value="set(l.wound, $event)"
        />
        <div v-if="ideas(l).length" class="ideas">
          <span class="ideas-label">{{ t('home.create.setup.woundIdeas') }}</span>
          <button
            v-for="(w, i) in ideas(l)"
            :key="i"
            type="button"
            class="idea"
            :title="w.lie"
            :data-testid="`setup-${l.id}-idea-${i}`"
            @click="borrow(l, w)"
          >
            {{ w.wound }}
          </button>
        </div>
      </template>
      <template v-if="l.lie">
        <label class="q-label" :for="`setup-q-${l.lie.id}`">{{ l.lie.question }}</label>
        <SetupField
          :id="`setup-q-${l.lie.id}`"
          :model-value="value(l.lie)"
          :placeholder="l.lie.placeholder"
          :multiline="true"
          :testid="`setup-${l.lie.id}`"
          @update:model-value="set(l.lie, $event)"
        />
      </template>
    </div>
    <p v-if="spark" class="spark" data-testid="setup-spark">
      <Sparkles :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ spark }}</span>
    </p>
  </div>
</template>

<style scoped>
.leads {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4) var(--space-5);
}
@media (max-width: 720px) {
  .leads {
    grid-template-columns: minmax(0, 1fr);
  }
}
.lead {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}
.q-label {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.q-label:first-child {
  margin-top: 0;
}
.kinds {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.kind {
  border: 1px solid var(--line-strong);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-meta);
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  cursor: pointer;
}
.kind:hover {
  background: var(--sheet-sunken);
}
.kind[aria-checked='true'] {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--sheet);
}
.kind-line {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.ideas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.ideas-label {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.idea {
  border: 1px dashed var(--line-strong);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  padding: 3px 10px;
  border-radius: var(--radius-pill);
  cursor: pointer;
  text-align: left;
}
.idea:hover {
  color: var(--ink);
  border-color: var(--ink-muted);
}
.spark {
  order: -1;
  grid-column: 1 / -1;
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  margin: 0;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--label-vermilion) 10%, var(--sheet));
  font: var(--type-synopsis);
  color: var(--ink);
}
.spark svg {
  flex: none;
  margin-top: 4px;
  color: var(--label-vermilion);
}
</style>
