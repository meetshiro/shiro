<script setup lang="ts">
import {
  PROSE_DEFAULTS,
  PROSE_RULES,
  RARE_RANK_MAX,
  proseDefaults,
  proseRules,
  type ProseList,
  type ProseSettings,
} from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useProseStore } from '../../stores/prose'
import { useWorkspaceStore } from '../../stores/workspace'

// The prose report's settings for this project: thresholds, checks turned off, and words added
// to the built-in lists or never flagged. Saved in the project, so they travel with the book.
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
const prose = useProseStore()
const workspace = useWorkspaceStore()

type NumberKey =
  | 'targetGrade'
  | 'floorGrade'
  | 'hardGrade'
  | 'veryHardGrade'
  | 'minWords'
  | 'echoWindow'
  | 'minLength'
  | 'overuse'
  | 'sticky'
  | 'rareRank'
const NUMBERS: NumberKey[] = [
  'targetGrade',
  'floorGrade',
  'hardGrade',
  'veryHardGrade',
  'minWords',
  'echoWindow',
  'minLength',
  'overuse',
  'sticky',
  'rareRank',
]
const LISTS: ProseList[] = ['filler', 'cliche', 'tag', 'simpler']
/** The book's readers set the grades; Reset goes back to theirs. */
const defaults = computed(() => {
  void workspace.version
  return workspace.vault ? proseDefaults(workspace.vault.project) : PROSE_DEFAULTS
})
/** Checks the book cannot use (strong language for adults, acronyms in fiction) are not offered. */
const rules = computed(() => {
  void workspace.version
  return proseRules(workspace.vault?.project ?? {})
})

const draft = ref<ProseSettings>(structuredClone(defaults.value))
const lists = ref<Record<ProseList | 'ignore', string>>({
  filler: '',
  cliche: '',
  tag: '',
  simpler: '',
  ignore: '',
})
function fill(s: ProseSettings) {
  draft.value = structuredClone({ ...s, extra: { ...s.extra }, off: [...s.off] })
  for (const l of LISTS) lists.value[l] = (s.extra[l] ?? []).join('\n')
  lists.value.ignore = s.ignore.join('\n')
}
watch(open, (o) => o && fill(prose.settings), { immediate: true })

const lines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
function setNumber(k: NumberKey, e: Event) {
  const v = (e.target as HTMLInputElement).valueAsNumber
  if (Number.isFinite(v)) draft.value[k] = v
}
function setCheck(rule: (typeof PROSE_RULES)[number], on: boolean) {
  const off = draft.value.off.filter((r) => r !== rule)
  draft.value.off = on ? off : [...off, rule]
}
async function save() {
  await prose.save({
    ...draft.value,
    extra: Object.fromEntries(LISTS.map((l) => [l, lines(lists.value[l])])),
    ignore: lines(lists.value.ignore),
  })
  open.value = false
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog prose-settings">
        <DialogTitle class="shiro-dialog-title">{{ t('prose.edit.title') }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">
          {{ t('prose.edit.description') }}
        </DialogDescription>
        <form @submit.prevent="save">
          <fieldset>
            <legend class="shiro-group-label">{{ t('prose.edit.thresholds') }}</legend>
            <label v-for="k in NUMBERS" :key="k" class="row">
              <span>{{ t(`prose.edit.${k}`) }}</span>
              <input
                class="shiro-input"
                type="number"
                min="0"
                :max="k === 'rareRank' ? RARE_RANK_MAX : undefined"
                :step="k === 'overuse' ? 0.5 : k === 'rareRank' ? 100 : 1"
                :value="draft[k]"
                :data-testid="`prose-${k}`"
                @input="setNumber(k, $event)"
              />
            </label>
          </fieldset>
          <fieldset>
            <legend class="shiro-group-label">{{ t('prose.edit.checks') }}</legend>
            <div class="checks">
              <label v-for="r in rules" :key="r" class="check">
                <input
                  type="checkbox"
                  :checked="!draft.off.includes(r)"
                  @change="setCheck(r, ($event.target as HTMLInputElement).checked)"
                />
                {{ t(`prose.names.${r}`) }}
              </label>
            </div>
          </fieldset>
          <fieldset>
            <legend class="shiro-group-label">{{ t('prose.edit.lists') }}</legend>
            <p class="hint">{{ t('prose.edit.listsHint') }}</p>
            <label v-for="l in [...LISTS, 'ignore' as const]" :key="l" class="shiro-field">
              {{ t(`prose.edit.${l}`) }}
              <textarea v-model="lists[l]" class="area" rows="3" :data-testid="`prose-list-${l}`" />
            </label>
          </fieldset>
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button reset" @click="fill(defaults)">
              {{ t('prose.edit.reset') }}
            </button>
            <button
              v-if="prose.ignored.length"
              type="button"
              class="shiro-button"
              data-testid="prose-forget"
              @click="prose.forgetIgnored()"
            >
              {{ t('prose.edit.forget', { n: prose.ignored.length }, prose.ignored.length) }}
            </button>
            <DialogClose class="shiro-button">{{ t('prose.edit.cancel') }}</DialogClose>
            <button type="submit" class="shiro-button primary" data-testid="prose-save">
              {{ t('prose.edit.save') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
fieldset {
  margin: 16px 0 0;
  padding: 0;
  border: 0;
}
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 6px;
  font: var(--type-ui-body);
}
.row input {
  width: 84px;
}
.checks {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px 12px;
}
.check {
  display: flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body);
}
.hint {
  margin: 0 0 10px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.area {
  padding: 8px 10px;
  border: 1px solid var(--line-control);
  border-radius: var(--radius-md);
  background: var(--paper);
  color: var(--ink);
  font: var(--type-ui-body);
  resize: vertical;
}
.reset {
  margin-right: auto;
}
input:focus-visible,
textarea:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
