<script setup lang="ts">
import { langOf } from '@shiro/core'
import { markColor, markName, marksIn } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStoryStore } from '../../stores/story'

// Findings, a part of Write's panel (docs/analysis 21.2): the scene's marks and what Shiro found in
// it, each line showing its passage. Who is in the scene and what each one knows is on their names in
// the scene's details; what changes here is a row there too.
const props = defineProps<{ scene: string }>()
const emit = defineEmits<{ passage: [quote: string]; say: [text: string] }>()
const { t, locale } = useI18n()
const story = useStoryStore()
const lang = computed(() => langOf(locale.value))
const marks = computed(() => {
  const d = story.data
  if (!d) return []
  return marksIn(d.readings(props.scene)).map((m) => {
    const k = story.markKinds.find((x) => x.id === m.kind)
    return {
      ...m,
      name: k ? markName(k, lang.value) : m.kind,
      color: k ? markColor(k) : 'var(--ink-muted)',
      line: k?.line ?? 'solid',
      mine: m.by.startsWith('writer:'),
    }
  })
})

const findings = computed(() =>
  story.findings.filter(
    (f) => !story.isDismissed(f.id) && f.passages.some((p) => p.scene === props.scene),
  ),
)

async function unmark(id: string, by: string) {
  if (await story.removeMark(props.scene, id, by)) emit('say', t('here.unmarked'))
}
</script>

<template>
  <div class="here" data-testid="findings-panel">
    <section class="block">
      <h3 class="t-section-title">{{ t('here.marks') }}</h3>
      <p v-if="!marks.length" class="muted">{{ t('here.noMarks') }}</p>
      <ul v-else class="list">
        <li v-for="m in marks" :key="m.id" class="mark" :data-here-mark="m.kind">
          <button type="button" class="link quote" @click="emit('passage', m.quote)">
            <span class="sample" :class="`line-${m.line}`" :style="{ '--story-mark': m.color }">{{
              m.name
            }}</span>
            <q>{{ m.quote }}</q>
          </button>
          <button type="button" class="link small" @click="unmark(m.id, m.by)">
            {{ m.mine ? t('here.unmark') : t('here.reject') }}
          </button>
        </li>
      </ul>
    </section>

    <section class="block">
      <h3 class="t-section-title">{{ t('here.findings') }}</h3>
      <p v-if="!findings.length" class="muted">{{ t('here.noFindings') }}</p>
      <ul v-else class="list">
        <li
          v-for="f in findings"
          :key="f.id"
          class="finding"
          :class="f.severity"
          data-testid="here-finding"
        >
          <span class="sr-only">{{ t(`world.continuity.severities.${f.severity}`) }}: </span>
          <span>{{ f.message }}</span>
          <template v-for="p in f.passages" :key="p.scene + (p.quote ?? '')">
            <button
              v-if="p.scene === scene && p.quote"
              type="button"
              class="link small"
              @click="emit('passage', p.quote)"
            >
              {{ t('here.show') }}
            </button>
          </template>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.here {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 4px 12px 12px;
}
.block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
h3 {
  margin: 0;
}
.line,
.muted {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.muted {
  color: var(--ink-muted);
}
.small {
  font: var(--type-ui-meta);
}
.list,
.knows {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.knows {
  gap: 2px;
  padding-left: 12px;
  border-left: 2px solid var(--line);
}
.knows li,
.change,
.mark,
.finding {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.found .what,
.change.found > span {
  font-style: italic;
}
.stance,
.from,
.tag {
  color: var(--ink-muted);
}
.tag {
  margin-left: 6px;
  font: var(--type-ui-body);
}
.link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ink);
  text-align: left;
  text-decoration: underline;
  cursor: pointer;
}
.link:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}
.name {
  font: var(--type-ui-body);
}
.quote {
  display: flex;
  flex-direction: column;
  gap: 2px;
  color: var(--ink);
}
.quote q {
  color: var(--ink-muted);
}
.sample {
  text-decoration-line: underline;
  text-decoration-color: var(--story-mark);
  text-decoration-thickness: 2px;
  text-underline-offset: 4px;
}
.sample.line-dotted {
  text-decoration-style: dotted;
}
.sample.line-dashed {
  text-decoration-style: dashed;
}
.sample.line-wavy {
  text-decoration-style: wavy;
}
.finding.error {
  border-left: 3px solid var(--danger);
  padding-left: 6px;
}
.finding.warning {
  border-left: 3px dashed var(--warning);
  padding-left: 6px;
}
.finding.note {
  border-left: 3px dotted var(--line);
  padding-left: 6px;
}
</style>
