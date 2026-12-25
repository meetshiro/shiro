<script setup lang="ts">
import { Check, FileText } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useWorkspaceStore } from '../../stores/workspace'
import type { Composer } from './useComposer'

// What `/`, `#` and `@` offer as the writer types, in the Shiro panel and on the closed chat's
// line. The box around it (where it opens) belongs to each.
const props = defineProps<{ c: Composer }>()
const {
  openMenu,
  slash,
  menuIndex,
  pickCommand,
  skillMatches,
  skillQ,
  pickSkill,
  mentionItems,
  pickMention,
} = props.c
const { t } = useI18n()
const router = useRouter()
const workspace = useWorkspaceStore()
function openSkills(view?: 'gallery') {
  void router.push({
    name: 'settings',
    params: { section: view ? 'plugins' : 'skills' },
    query: {
      ...(workspace.currentId ? { from: workspace.currentId } : {}),
      ...(view ? { view, type: 'skill' } : {}),
    },
  })
}
</script>

<template>
  <ul v-if="openMenu === 'slash'" role="listbox" :aria-label="t('shiro.commandsMenu')">
    <li
      v-for="(cmd, i) in slash"
      :key="cmd.id"
      role="option"
      :aria-selected="i === menuIndex"
      @mousedown.prevent="pickCommand(cmd.id)"
    >
      <b>/{{ cmd.id }}</b
      ><span v-if="cmd.hint" class="cmd-text"
        ><span>{{ cmd.label }}</span
        ><small>{{ cmd.hint }}</small></span
      ><span v-else>{{ cmd.label }}</span>
    </li>
  </ul>
  <template v-else-if="openMenu === 'skill'">
    <p v-if="!skillMatches.length" class="popup-note" role="status">
      {{ t('shiro.noSkill', { name: skillQ }) }}
    </p>
    <ul v-else role="listbox" :aria-label="t('shiro.skills')" data-testid="skill-menu">
      <li
        v-for="(s, i) in skillMatches"
        :key="s.name"
        role="option"
        :aria-selected="i === menuIndex"
        @mousedown.prevent="pickSkill(s.name)"
      >
        <span class="dot" :data-colour="s.colour" aria-hidden="true">{{ s.initials }}</span>
        <b>{{ s.title }}</b>
        <span>{{ t(`shiro.skill.kind.${s.kind}`) }}</span>
        <span v-if="s.on" class="on"
          ><Check :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('shiro.skillOn') }}</span
        >
      </li>
    </ul>
    <button type="button" class="popup-link" @mousedown.prevent="openSkills('gallery')">
      {{ t('shiro.skill.browse') }}
    </button>
  </template>
  <ul v-else role="listbox" :aria-label="t('shiro.addContext')">
    <li
      v-for="(m, i) in mentionItems"
      :key="m.id"
      role="option"
      :aria-selected="i === menuIndex"
      @mousedown.prevent="pickMention(m)"
    >
      <template v-if="m.kind === 'files'"
        ><FileText :size="14" :stroke-width="1.8" aria-hidden="true" /><b>{{
          t('shiro.addFiles')
        }}</b></template
      >
      <template v-else
        ><b>{{ m.label }}</b
        ><span>{{
          t(m.kind === 'scene' ? 'shiro.kinds.scene' : 'shiro.kinds.entry')
        }}</span></template
      >
    </li>
  </ul>
</template>

<style scoped>
ul {
  margin: 0;
  padding: 0;
  list-style: none;
  /* Nine rows: the @ menu's eight places and its file row show without scrolling. */
  max-height: 296px;
  overflow: auto;
}
li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 4px 8px;
  border-radius: var(--radius-md);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  cursor: pointer;
}
li b {
  font-weight: 500;
  color: var(--ink);
}
li[aria-selected='true'],
li:hover {
  background: var(--hover);
}
li .cmd-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 2px 0;
}
li .cmd-text small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
li .on {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: auto;
  font: var(--type-ui-label);
  color: var(--ai);
}
.popup-note {
  margin: 0;
  padding: 8px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.popup-link {
  display: block;
  width: 100%;
  margin-top: 2px;
  padding: 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ai);
  font: var(--type-ui-body-strong);
  text-align: left;
}
.popup-link:hover {
  background: var(--ai-soft);
}
.dot {
  display: inline-grid;
  flex: none;
  place-items: center;
  box-sizing: border-box;
  min-width: 24px;
  height: 24px;
  padding: 0 4px;
  border-radius: var(--radius-pill);
  color: var(--on-ink);
  font: 600 9px/1 var(--font-sans);
  letter-spacing: 0.02em;
}
.dot[data-colour='indigo'] {
  background: var(--label-indigo);
}
.dot[data-colour='moss'] {
  background: var(--label-moss);
}
.dot[data-colour='plum'] {
  background: var(--label-plum);
}
.dot[data-colour='slate'] {
  background: var(--label-slate);
}
.dot[data-colour='vermilion'] {
  background: var(--label-vermilion);
}
</style>
