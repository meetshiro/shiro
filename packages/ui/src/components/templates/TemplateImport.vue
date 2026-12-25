<script setup lang="ts">
import type { AppTemplateReport } from '@shiro/core'
import type { TemplateClash, TemplateShareProblem, TemplateShareSource } from '@shiro/sdk'
import { Upload } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useNoticesStore } from '../../stores/notices'
import { shareToken, useTemplateSharesStore } from '../../stores/templateShares'
import { useTemplateLibrary, type ImportResult } from './templateLibrary'

// Import template… (docs/templates/README.md, “Sharing by file”), on the shelf, in Settings › Book
// › Templates and in My library: a .shirotemplate, a template's Markdown file, or a plugin folder.
// It is checked as the gallery checks a plugin before anything is added, and refused with the
// reasons; a template whose id is already the writer's waits for Replace or Keep both, never
// overwritten unasked. A template from another app (4.7: Scrivener, Novelcrafter, a codex
// spreadsheet) comes through the same door, found by its content, and its report says what came
// across. Signed in, a share link pasted here opens the template it shares (TemplateShareDialog).
defineProps<{ quiet?: boolean }>()
const emit = defineEmits<{ imported: [names: string[]] }>()
const { t } = useI18n()
const notices = useNoticesStore()
const library = useTemplateLibrary()

const open = ref(false)
const busy = ref(false)
const problems = ref<TemplateShareProblem[]>([])
const clashes = ref<TemplateClash[]>([])
/** Another app's template, once in: what came across and what did not. */
const report = ref<(AppTemplateReport & { came: string[]; left: string[] }) | null>(null)
let pending: AppTemplateReport | undefined
let resolve: Extract<ImportResult, { clashes: TemplateClash[] }>['resolve'] | null = null
const file = ref<HTMLInputElement>()
const folder = ref<HTMLInputElement>()
const route = useRoute()
const router = useRouter()
const shares = useTemplateSharesStore()
const pasted = ref('')
const notLink = ref(false)

function openLink() {
  const token = shareToken(pasted.value)
  notLink.value = !token
  if (!token) return
  open.value = false
  pasted.value = ''
  void router.replace({ query: { ...route.query, 'template-link': token } })
}

function start() {
  problems.value = []
  clashes.value = []
  report.value = null
  resolve = null
  open.value = true
}

function done(names: string[]) {
  // Another app's template stays open on its report until the writer has read it.
  if (pending) report.value = { ...pending, ...library.reportLines(pending) }
  else open.value = false
  notices.say(
    t('templates.library.imported', { name: names[0] ?? '', n: names.length }, names.length),
  )
  emit('imported', names)
}

async function take(source: TemplateShareSource | { file: string; data: Uint8Array }) {
  busy.value = true
  problems.value = []
  clashes.value = []
  try {
    const r = await library.importFrom(source)
    pending = 'report' in r ? r.report : undefined
    if (r.done) done(r.names)
    else if ('problems' in r) problems.value = r.problems
    else {
      clashes.value = r.clashes
      resolve = r.resolve
    }
  } catch {
    problems.value = [{ code: 'not-zip' }]
  } finally {
    busy.value = false
  }
}

async function keep(how: 'replace' | 'both') {
  if (!resolve || busy.value) return
  busy.value = true
  try {
    done(await resolve(how))
  } finally {
    busy.value = false
  }
}

async function pickedFile(ev: Event) {
  const input = ev.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  // Read by its content, whatever its extension: a zip, a template's Markdown, another app's.
  await take({ file: f.name, data: new Uint8Array(await f.arrayBuffer()) })
}

/** A plugin folder: each text file by its path in the folder, the folder's name first. */
async function pickedFolder(ev: Event) {
  const input = ev.target as HTMLInputElement
  const list = [...(input.files ?? [])]
  input.value = ''
  const files: Record<string, string> = {}
  for (const f of list) {
    const rel = f.webkitRelativePath || f.name
    if (/(^|\/)(node_modules|\.git)\//.test(rel) || !/\.(md|ya?ml|json|txt|svg)$/i.test(rel))
      continue
    files[rel] = await f.text()
  }
  await take({ files })
}
</script>

<template>
  <button
    type="button"
    class="shiro-button"
    :class="{ quiet }"
    data-testid="template-import"
    @click="start"
  >
    <Upload :size="16" :stroke-width="1.8" aria-hidden="true" />
    {{ t('templates.library.import') }}
  </button>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog" data-testid="template-import-dialog">
        <template v-if="report">
          <DialogTitle class="shiro-dialog-title">{{
            t('templates.library.appReport.title', {
              app: t(`templates.library.appReport.apps.${report.app}`),
            })
          }}</DialogTitle>
          <div class="report" data-testid="template-import-report">
            <p>{{ t('templates.library.appReport.came') }}</p>
            <ul>
              <li v-for="(line, i) in report.came" :key="i">{{ line }}</li>
            </ul>
            <template v-if="report.left.length">
              <p>{{ t('templates.library.appReport.left') }}</p>
              <ul data-testid="template-import-report-left">
                <li v-for="(line, i) in report.left" :key="i">{{ line }}</li>
              </ul>
            </template>
            <p v-else>{{ t('templates.library.appReport.all') }}</p>
          </div>
          <div class="shiro-dialog-actions">
            <DialogClose
              class="shiro-button primary"
              type="button"
              data-testid="template-import-done"
              >{{ t('templates.library.appReport.done') }}</DialogClose
            >
          </div>
        </template>
        <template v-else-if="clashes.length">
          <DialogTitle class="shiro-dialog-title">{{
            t('templates.library.clashTitle', { name: clashes[0]!.name || clashes[0]!.id })
          }}</DialogTitle>
          <DialogDescription class="shiro-dialog-text">{{
            t('templates.library.clashMessage')
          }}</DialogDescription>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              t('templates.settings.cancel')
            }}</DialogClose>
            <button
              type="button"
              class="shiro-button"
              data-testid="template-import-replace"
              :disabled="busy"
              @click="keep('replace')"
            >
              {{ t('templates.library.replace') }}
            </button>
            <button
              type="button"
              class="shiro-button primary"
              data-testid="template-import-both"
              :disabled="busy"
              @click="keep('both')"
            >
              {{ t('templates.library.keepBoth') }}
            </button>
          </div>
        </template>
        <template v-else>
          <DialogTitle class="shiro-dialog-title">{{ t('templates.library.import') }}</DialogTitle>
          <DialogDescription class="shiro-dialog-text">{{
            t('templates.library.importHint')
          }}</DialogDescription>
          <div
            v-if="problems.length"
            class="refused"
            role="alert"
            data-testid="template-import-refused"
          >
            <p>{{ t('templates.library.refused') }}</p>
            <ul>
              <li v-for="(p, i) in problems" :key="i">{{ library.problemLine(p) }}</li>
            </ul>
          </div>
          <form v-if="shares.signedIn" class="link" @submit.prevent="openLink">
            <label>
              <span>{{ t('templates.share.fromLink') }}</span>
              <input
                v-model="pasted"
                class="shiro-input"
                type="url"
                :aria-label="t('templates.share.linkLabel')"
                data-testid="template-import-link"
              />
            </label>
            <button type="submit" class="shiro-button" :disabled="!pasted.trim()">
              {{ t('templates.share.openLink') }}
            </button>
            <p v-if="notLink" class="refused" role="alert">{{ t('templates.share.notLink') }}</p>
          </form>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              t('templates.settings.cancel')
            }}</DialogClose>
            <button type="button" class="shiro-button" :disabled="busy" @click="folder?.click()">
              {{ t('templates.library.importFolder') }}
            </button>
            <button
              type="button"
              class="shiro-button primary"
              :disabled="busy"
              @click="file?.click()"
            >
              {{ t('templates.library.importFile') }}
            </button>
          </div>
          <input
            ref="file"
            type="file"
            accept=".shirotemplate,.zip,.md,.scrivtemplate,.csv"
            hidden
            data-testid="template-import-file"
            :aria-label="t('templates.library.importFile')"
            @change="pickedFile"
          />
          <input
            ref="folder"
            type="file"
            webkitdirectory
            multiple
            hidden
            data-testid="template-import-folder"
            :aria-label="t('templates.library.importFolder')"
            @change="pickedFolder"
          />
        </template>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.link {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-3);
}
.link label {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 12rem;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.link .refused {
  flex-basis: 100%;
  margin: 0;
}
.refused {
  margin-top: var(--space-3);
  font: var(--type-ui-body);
  color: var(--danger);
}
.refused p {
  margin: 0;
}
.report {
  margin-top: var(--space-3);
  font: var(--type-ui-body);
}
.report p {
  margin: var(--space-2) 0 0;
  font-weight: 600;
}
.report ul {
  margin: var(--space-1) 0 0;
  padding-left: var(--space-4);
  overflow-wrap: anywhere;
}
.refused ul {
  margin: var(--space-1) 0 0;
  padding-left: var(--space-4);
  overflow-wrap: anywhere;
}
</style>
