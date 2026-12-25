<script setup lang="ts">
import { langOf, type BookTemplate } from '@shiro/core'
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSettingUpStore } from '../../stores/settingUp'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'
import SetupDialog from '../templates/SetupDialog.vue'
import AiSetupDialog from './AiSetupDialog.vue'

// A book being set up, opened (docs/start-with-ai, "Coming back"): its steps again where the writer
// left them, a template's setup screen here. Closed, a strip says where the setup stands, with
// Continue and Stop here.
const { t } = useI18n()
const settingUp = useSettingUpStore()
const workspace = useWorkspaceStore()
const templates = useTemplatesStore()

const s = computed(() => settingUp.current)

/** The template a setup screen was left on, in the book's language. */
const template = computed<BookTemplate | null>(() => {
  const id = s.value?.by === 'template' ? s.value.template : undefined
  const v = workspace.vault
  if (!id || !v) return null
  const lang = langOf(v.project.language)
  return (templates.forNewProject(lang).projects.find((x) => x.id === id) as BookTemplate) ?? null
})

const dialogOpen = computed({
  get: () => settingUp.showing && !!template.value,
  set: (o: boolean) => {
    settingUp.showing = o
  },
})

let timer: ReturnType<typeof setTimeout> | undefined
function changed(answers: Record<string, string>, step: string) {
  const now = s.value
  const k = template.value
  if (!now || !k) return
  clearTimeout(timer)
  timer = setTimeout(() => {
    void settingUp.save({
      ...now,
      answers,
      step,
      ...(k.steps.find((x) => x.id === step)?.title
        ? { label: k.steps.find((x) => x.id === step)!.title }
        : {}),
    })
  }, 500)
}
onBeforeUnmount(() => clearTimeout(timer))

async function done() {
  clearTimeout(timer)
  await settingUp.save(null)
}

/** The strip's line: the step's name when it has one. */
const line = computed(() =>
  s.value?.label ? t('home.settingUp.step', { step: s.value.label }) : t('home.settingUp.plain'),
)
// With AI's steps show on their sheet; a template's in its setup screen. A book opened
// while it is being set up (from Home, again) goes back to its step.
onMounted(() => {
  if (s.value) settingUp.showing = true
})
/** With AI's one sheet, from the idea to the first draft (pick 7A). */
const sheet = computed(() => s.value?.by === 'ai')
/**
 * With AI's book is not the writer's until it is through (2026-12-03): its sheet always
 * shows over it, and closing goes to Home. The strip is for a template's setup screen, closed.
 */
watch(
  () => s.value?.by === 'ai' && !settingUp.showing,
  (hidden) => {
    if (hidden) settingUp.showing = true
  },
  { immediate: true },
)
const strip = computed(() => !!s.value && !settingUp.showing && !!template.value)
/**
 * Stop here: the setting up ends and the book is the writer's as it stands. With AI's drafts go
 * into their scenes first, as one change of Shiro's.
 */
function stop() {
  void settingUp.drop()
}
</script>

<template>
  <SetupDialog
    v-if="template"
    v-model:open="dialogOpen"
    :template="template"
    :resume="{ answers: s?.answers, step: s?.step, target: s?.target ?? null }"
    @changed="changed"
    @done="done"
  />
  <AiSetupDialog v-if="sheet" />
  <div v-if="strip" class="setting-up-strip" role="status" data-testid="setting-up-strip">
    <span>{{ line }}</span>
    <button
      type="button"
      class="shiro-button small"
      data-testid="setting-up-continue"
      @click="settingUp.showing = true"
    >
      {{ t('start.continue') }}
    </button>
    <button type="button" class="link" data-testid="setting-up-blank" @click="stop">
      {{ t('start.flow.stop') }}
    </button>
  </div>
</template>

<style scoped>
.setting-up-strip {
  position: fixed;
  left: 50%;
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: calc(100 * var(--vw) - 32px);
  padding: 6px 8px 6px 14px;
  border-radius: var(--radius-pill);
  background: var(--ai-soft);
  color: var(--ai);
  font: var(--type-ui-body);
  box-shadow: var(--shadow-sm, 0 1px 3px rgba(0, 0, 0, 0.12));
  transform: translateX(-50%);
}
.link {
  padding: 0 6px;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: inherit;
  cursor: pointer;
}
.link:hover {
  color: var(--ink);
  text-decoration: underline;
}
</style>
