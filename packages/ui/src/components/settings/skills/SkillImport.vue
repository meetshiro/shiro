<script setup lang="ts">
import {
  checkEntries,
  checkSkill,
  checkSkillUrl,
  checkSkillZip,
  hasErrors,
  type CheckedSkill,
} from '@shiro/ai'
import { CloudError } from '@shiro/core'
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
import { useBackend } from '../../../backend/types'
import { useSkillsStore } from '../../../stores/skills'
import SkillPreview from './SkillPreview.vue'

// Import (open-source writers first): a skill folder, a SKILL.md, a .zip or a link, checked and
// shown in full before it is saved. Nothing here needs an account or a Shiro server; a link is
// fetched only when the writer asks.
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [name: string] }>()
const { t } = useI18n()
const backend = useBackend()
const skills = useSkillsStore()

const checked = ref<CheckedSkill | null>(null)
const url = ref('')
const reading = ref(false)
const error = ref<string | null>(null)
const folder = ref<HTMLInputElement>()
const file = ref<HTMLInputElement>()

watch(open, (o) => {
  if (!o) return
  checked.value = null
  url.value = ''
  error.value = null
})

async function pickedFolder(ev: Event) {
  const input = ev.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  const entries: Record<string, Uint8Array> = {}
  for (const f of files)
    entries[f.webkitRelativePath || f.name] = new Uint8Array(await f.arrayBuffer())
  checked.value = checkEntries(entries)
}

async function pickedFile(ev: Event) {
  const input = ev.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  const data = new Uint8Array(await f.arrayBuffer())
  checked.value = /\.zip$/i.test(f.name) ? checkSkillZip(data) : checkSkill({ 'SKILL.md': data })
}

async function readUrl() {
  if (!url.value.trim()) return
  reading.value = true
  try {
    const doFetch = (u: string) => (backend.fetch ?? fetch)(u)
    checked.value = await checkSkillUrl(url.value, doFetch as typeof fetch)
  } finally {
    reading.value = false
  }
}

const refused = computed(
  () => !!checked.value && (!checked.value.skill || hasErrors(checked.value)),
)
const taken = computed(() => {
  const s = checked.value?.skill
  if (!s) return false
  return skills.account.some((x) => x.name === s.name)
})

async function add() {
  const c = checked.value
  if (!c?.skill || refused.value) return
  error.value = null
  try {
    await skills.saveImported(c)
    open.value = false
    emit('saved', c.skill.name)
  } catch (e) {
    error.value =
      e instanceof CloudError && e.code === 'exists'
        ? t('settings.skills.exists', { name: c.skill.name })
        : (e as Error).message === 'offline'
          ? t('settings.skills.offline')
          : t('settings.skills.failed')
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog skill-dialog" data-testid="skill-import-dialog">
        <DialogTitle class="shiro-dialog-title">{{
          t('settings.skills.importer.title')
        }}</DialogTitle>
        <DialogDescription class="note">{{
          t('settings.skills.importer.intro')
        }}</DialogDescription>
        <div class="sources">
          <button type="button" class="shiro-button" @click="folder?.click()">
            {{ t('settings.skills.importer.folder') }}
          </button>
          <button type="button" class="shiro-button" @click="file?.click()">
            {{ t('settings.skills.importer.file') }}
          </button>
          <input
            ref="folder"
            type="file"
            hidden
            webkitdirectory
            multiple
            data-testid="skill-import-folder"
            @change="pickedFolder"
          />
          <input
            ref="file"
            type="file"
            hidden
            accept=".md,.zip,text/markdown,application/zip"
            data-testid="skill-import-file"
            @change="pickedFile"
          />
        </div>
        <form class="link" @submit.prevent="readUrl">
          <label class="shiro-field">
            {{ t('settings.skills.importer.url') }}
            <span class="row">
              <input
                v-model="url"
                class="shiro-input"
                name="url"
                type="url"
                inputmode="url"
                placeholder="https://github.com/…"
                autocomplete="off"
              />
              <button type="submit" class="shiro-button" :disabled="reading || !url.trim()">
                {{
                  reading
                    ? t('settings.skills.importer.reading')
                    : t('settings.skills.importer.read')
                }}
              </button>
            </span>
            <small>{{ t('settings.skills.importer.urlHint') }}</small>
          </label>
        </form>

        <template v-if="checked">
          <SkillPreview
            v-if="checked.skill"
            :skill="checked.skill"
            :problems="checked.problems"
            :files="Object.keys(checked.files)"
          />
          <ul v-else class="refusal">
            <li v-for="(p, i) in checked.problems" :key="i" data-testid="skill-problem">
              {{ t(`settings.skills.problems.${p.code}`, { detail: p.detail ?? '' }) }}
            </li>
          </ul>
          <p v-if="refused" class="error" role="alert">
            {{ t('settings.skills.importer.refused') }}
          </p>
          <div v-else-if="taken" class="shiro-field to">
            <small class="warn">{{
              t('settings.skills.editor.taken', { name: checked.skill!.name })
            }}</small>
          </div>
        </template>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
          <button
            type="button"
            class="shiro-button primary"
            :disabled="!checked?.skill || refused || taken"
            @click="add"
          >
            {{ t('settings.skills.importer.add') }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.skill-dialog {
  width: min(640px, calc(100 * var(--vw) - 32px));
}
.note {
  margin: 0 0 var(--space-4);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.sources {
  display: flex;
  gap: var(--space-2);
  margin-bottom: var(--space-4);
}
.link .row {
  display: flex;
  gap: var(--space-2);
}
.link .row input {
  flex: 1;
  min-width: 0;
}
.to {
  margin-top: var(--space-4);
}
.refusal {
  margin: 0;
  padding-left: 18px;
  font: var(--type-ui-body);
  color: var(--danger);
}
.warn {
  color: var(--warning);
}
.error {
  margin: var(--space-3) 0 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
