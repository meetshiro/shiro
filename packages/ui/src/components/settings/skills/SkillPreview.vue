<script setup lang="ts">
import type { Skill, SkillProblem } from '@shiro/ai'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSkillLabels } from '../../../composables/useSkillLabels'

// A skill before it is added, installed or reviewed: what it is for, what the checks found, and
// its full instructions, so the writer reads everything a model would.
const props = defineProps<{
  skill: Skill
  problems?: SkillProblem[]
  /** Extra file names, when the skill has some. */
  files?: string[]
}>()
const { t } = useI18n()
const label = useSkillLabels()
const sorted = computed(() =>
  [...(props.problems ?? [])].sort((a, b) =>
    a.level === b.level ? 0 : a.level === 'error' ? -1 : 1,
  ),
)
</script>

<template>
  <div class="preview" data-testid="skill-preview">
    <div class="head">
      <b>{{ label.title(skill) }}</b>
      <span class="kind">{{ t(`shiro.skill.kind.${skill.kind}`) }}</span>
    </div>
    <p class="desc">{{ label.description(skill) }}</p>
    <p v-if="skill.inspiredBy" class="inspired">
      {{ t('settings.skills.inspired', { name: skill.inspiredBy }) }}
    </p>
    <template v-if="sorted.length">
      <h4 class="shiro-group-label">{{ t('settings.skills.importer.checks') }}</h4>
      <ul class="problems">
        <li v-for="(p, i) in sorted" :key="i" :class="p.level" data-testid="skill-problem">
          <code v-if="p.file">{{ p.file }}</code>
          {{ t(`settings.skills.problems.${p.code}`, { detail: p.detail ?? '' }) }}
        </li>
      </ul>
    </template>
    <template v-if="skill.short">
      <h4 class="shiro-group-label">{{ t('settings.skills.importer.shortVersion') }}</h4>
      <pre class="text">{{ skill.short }}</pre>
    </template>
    <h4 class="shiro-group-label">{{ t('settings.skills.importer.instructions') }}</h4>
    <pre class="text" data-testid="skill-instructions">{{ skill.body }}</pre>
    <p v-if="files?.length" class="files">
      {{ t('settings.skills.importer.files', { names: files.join(', ') }) }}
    </p>
  </div>
</template>

<style scoped>
.preview {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.head {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.head b {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.kind {
  font: var(--type-overline);
  color: var(--ink-faint);
}
.desc,
.inspired,
.files {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.inspired {
  font-style: italic;
}
h4 {
  margin-top: 8px;
}
.problems {
  margin: 0;
  padding-left: 18px;
  font: var(--type-ui-body);
}
.problems .error {
  color: var(--danger);
}
.problems .warning {
  color: var(--warning);
}
.problems code {
  font: var(--type-mono-count);
}
.text {
  margin: 0;
  max-height: 220px;
  overflow: auto;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
