<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import { langOf } from '@shiro/core'
import { actionDescription, actionTitle, draftAction, type ActionDraft } from '@shiro/ai'
import { RefreshCw } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import ShiroSelect from '../base/ShiroSelect.vue'

// "Describe it to Shiro" (Actions, 5A): the writer says what the action should do, Shiro writes
// the whole file, and the draft shows as a card to add as it is or edit first. Nothing is saved
// until the writer adds it.
const props = defineProps<{
  /** Ids already in use, so the draft takes another. */
  taken: string[]
  /** A project is open: the action can live in it. */
  project: boolean
}>()
const emit = defineEmits<{
  add: [draft: Extract<ActionDraft, { ok: true }>, to: 'project' | 'library']
  edit: [draft: ActionDraft, to: 'project' | 'library']
  cancel: []
}>()
const { t, locale } = useI18n()
const ai = useAiStore()
const loc = computed(() => langOf(locale.value))

const request = ref('')
const to = ref<'project' | 'library'>(props.project ? 'project' : 'library')
const busy = ref(false)
const problem = ref('')
const draft = ref<ActionDraft | null>(null)
const box = useTemplateRef<HTMLTextAreaElement>('box')
let abort: AbortController | null = null
onMounted(() => box.value?.focus())
onBeforeUnmount(() => abort?.abort())

/** An id nobody uses: the model's, or the same with a number after it. */
function free(id: string) {
  if (!props.taken.includes(id)) return id
  let n = 2
  while (props.taken.includes(`${id}-${n}`)) n++
  return `${id}-${n}`
}

async function write() {
  const words = request.value.trim()
  if (!words || busy.value) return
  problem.value = ''
  draft.value = null
  busy.value = true
  abort = new AbortController()
  try {
    const m = await ai.handle('describe-action')
    if (!m) {
      problem.value = t('settings.actions.describe.noModel')
      return
    }
    let d = await draftAction(m, words, {
      ids: props.taken,
      plugin: to.value,
      signal: abort.signal,
    })
    if (d.ok && props.taken.includes(d.action.id)) {
      const id = free(d.action.id)
      d = {
        ...d,
        text: d.text.replace(/^id: .*$/m, `id: ${id}`),
        action: { ...d.action, id, key: `${to.value}/${id}` },
      }
    }
    draft.value = d
    if (!d.ok) problem.value = t('settings.actions.describe.failed')
  } catch (e) {
    if (!abort?.signal.aborted) problem.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
    abort = null
  }
}
function keys(e: KeyboardEvent) {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    void write()
  }
  if (e.key === 'Escape') {
    e.stopPropagation()
    emit('cancel')
  }
}
</script>

<template>
  <section
    class="describe"
    data-testid="action-describe"
    :aria-label="t('settings.actions.describe.title')"
  >
    <h3 class="title">
      <AiMark :size="16" :stroke-width="1.8" aria-hidden="true" />
      {{ t('settings.actions.describe.title') }}
    </h3>
    <textarea
      ref="box"
      v-model="request"
      rows="2"
      :placeholder="t('settings.actions.describe.placeholder')"
      :aria-label="t('settings.actions.describe.title')"
      :disabled="busy"
      @keydown="keys"
    />
    <div class="bar">
      <ShiroSelect
        v-if="project"
        v-model="to"
        class="value where"
        :aria-label="t('settings.actions.where')"
      >
        <option value="project">{{ t('settings.actions.whereProject') }}</option>
        <option value="library">{{ t('settings.actions.whereLibrary') }}</option>
      </ShiroSelect>
      <span class="spacer" />
      <button type="button" class="shiro-button quiet small" @click="emit('cancel')">
        {{ t('settings.actions.describe.cancel') }}
      </button>
      <button
        type="button"
        class="shiro-button primary small"
        :disabled="!request.trim() || busy"
        data-testid="describe-write"
        @click="write"
      >
        {{ busy ? t('settings.actions.describe.writing') : t('settings.actions.describe.write') }}
      </button>
    </div>
    <p v-if="problem" class="problem" role="alert">{{ problem }}</p>

    <article v-if="draft?.ok" class="draft" data-testid="action-draft">
      <div class="draft-head">
        <b class="draft-title">{{ actionTitle(draft.action, loc) }}</b>
        <span class="kind">{{ t(`settings.actions.kinds.${draft.action.kind}`) }}</span>
      </div>
      <p class="draft-desc">{{ actionDescription(draft.action, loc) }}</p>
      <p v-if="draft.action.surfaces.length" class="draft-meta">
        {{ draft.action.surfaces.map((s) => t(`settings.actions.surface.${s}`)).join(' · ') }}
      </p>
      <div class="draft-acts">
        <button
          type="button"
          class="shiro-button primary small"
          data-testid="draft-add"
          @click="draft.ok && emit('add', draft, to)"
        >
          {{ t('settings.actions.describe.add') }}
        </button>
        <button type="button" class="shiro-button small" @click="emit('edit', draft, to)">
          {{ t('settings.actions.describe.editFirst') }}
        </button>
        <button type="button" class="shiro-button quiet small" @click="write">
          <RefreshCw :size="14" :stroke-width="1.8" aria-hidden="true" />
          {{ t('settings.actions.describe.again') }}
        </button>
      </div>
    </article>
    <div v-else-if="draft" class="draft-acts">
      <button type="button" class="shiro-button small" @click="emit('edit', draft, to)">
        {{ t('settings.actions.describe.editFirst') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.describe {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
}
.title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font: var(--type-ui-body-strong);
  color: var(--ai);
}
textarea {
  width: 100%;
  min-height: 44px;
  padding: 0;
  border: 0;
  resize: vertical;
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  outline: none;
}
textarea::placeholder {
  color: var(--ink-faint);
}
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.where {
  margin: 0;
}
.spacer {
  flex: 1;
}
.problem {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
.draft {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: var(--space-3);
  border-radius: var(--radius-card);
  background: var(--sheet);
  box-shadow: 0 0 0 1px var(--edge);
}
.draft-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2);
}
.draft-title {
  font: var(--type-card-title);
  font-weight: 500;
}
.kind {
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.draft-desc,
.draft-meta {
  margin: 0;
  font: var(--type-ui-body);
}
.draft-meta {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.draft-acts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: 4px;
}
</style>
