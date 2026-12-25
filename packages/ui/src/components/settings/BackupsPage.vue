<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import { BACKUP_PASSPHRASE_MIN } from '@shiro/core'
import { Archive, CloudUpload, FolderOpen, RotateCcw } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useExactTime, useRelativeTime } from '../../composables/useRelativeTime'
import { useBackupsStore, type CloudCopy } from '../../stores/backups'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import SecretInput from '../SecretInput.vue'
import { useConfirm } from '../../composables/useConfirm'

// Settings, Backups: automatic rotating backups of local projects (desktop). Each project is
// zipped on open, on close and every few minutes into a folder the writer chooses; a restored
// copy always opens as a new project. Signed-in writers can also keep a copy in Shiro Cloud,
// sealed with a passphrase that never leaves this computer.
const { t, d } = useI18n()
const { asking, askOpen, ask, confirmAsk } = useConfirm()
const router = useRouter()
const backups = useBackupsStore()
const workspace = useWorkspaceStore()
const relative = useRelativeTime()
const exact = useExactTime()
onMounted(() => {
  void backups.load()
  void backups.cloudLoad()
  if (!workspace.loaded) void workspace.refresh()
})

const state = computed(() => backups.state)
const open = ref<string | null>(null)
const keepChoices = [5, 10, 20, 50, 100]
const everyChoices = [5, 10, 15, 30, 60]

const size = (n: number) =>
  n < 1024 * 1024
    ? t('settings.backups.kb', { n: Math.max(1, Math.round(n / 1024)) })
    : t('settings.backups.mb', { n: Math.round((n / 1024 / 1024) * 10) / 10 })

/** The projects on this computer, with their status, then copies of projects no longer here. */
const rows = computed(() => {
  const s = state.value
  const sets = backups.sets
  const local = workspace.projects
    .filter((p) => p.storage === 'local')
    .map((p) => ({
      key: p.id,
      id: p.id as string | undefined,
      title: p.title,
      status: s?.status[p.id],
      copies: sets.find((x) => x.projectId === p.id)?.copies ?? [],
    }))
  const gone = sets
    .filter((x) => !x.projectId || !local.some((l) => l.id === x.projectId))
    .map((x) => ({
      key: `set:${x.project}`,
      id: undefined,
      title: x.title,
      status: undefined,
      copies: x.copies,
    }))
  return [...local, ...gone]
})

function retitle(at: string) {
  return (title: string) =>
    t('settings.backups.restoredTitle', { title, date: d(new Date(at), 'short') })
}

async function openProject(id: string | undefined) {
  if (id) await router.push({ name: 'lens', params: { projectId: id, lens: 'write' } })
}

async function restore(file: string, at: string) {
  await openProject(await backups.restore(file, retitle(at)))
}

async function restoreFile() {
  await openProject(await backups.restoreFile(retitle(new Date().toISOString())))
}

// ---------------------------------------------------------------- cloud
const pass = ref('')
const again = ref('')
const unlock = ref('')

async function turnOn() {
  if (await backups.cloudEnable(pass.value, again.value)) {
    pass.value = ''
    again.value = ''
  }
}

async function cloudRestore(c: CloudCopy) {
  await openProject(await backups.cloudRestore(c, retitle(c.createdAt)))
}

const cloudMessage = computed(() => {
  switch (backups.cloudError) {
    case 'short':
      return t('settings.backups.cloud.short', { n: BACKUP_PASSPHRASE_MIN })
    case 'mismatch':
      return t('settings.backups.cloud.mismatch')
    case 'passphrase':
      return t('settings.backups.cloud.wrong')
    case 'full':
      return t('settings.backups.cloud.full')
    case 'failed':
      return t('settings.backups.cloud.failed')
    default:
      return null
  }
})
</script>

<template>
  <p class="intro">{{ t('settings.backups.intro') }}</p>

  <template v-if="state">
    <div class="shiro-islands">
      <section class="shiro-island">
        <div class="row">
          <div>
            <b>{{ t('settings.backups.auto') }}</b>
            <small>{{ t('settings.backups.autoHint') }}</small>
          </div>
          <button
            type="button"
            role="switch"
            class="switch"
            data-testid="backups-enabled"
            :aria-checked="state.enabled"
            :aria-label="t('settings.backups.auto')"
            @click="backups.set({ enabled: !state.enabled })"
          />
        </div>

        <div class="row">
          <div>
            <b>{{ t('settings.backups.folder') }}</b>
            <code data-testid="backups-folder">{{
              state.folder || t('publish.storage.browser')
            }}</code>
            <small>{{ t('settings.backups.folderHint') }}</small>
          </div>
          <div class="inline">
            <button
              v-if="state.custom"
              type="button"
              class="action"
              :disabled="!!backups.busy"
              @click="backups.set({ defaultFolder: true })"
            >
              {{ t('settings.backups.useDefault') }}
            </button>
            <button
              type="button"
              class="action"
              data-testid="backups-choose"
              :disabled="!!backups.busy"
              @click="backups.pickFolder()"
            >
              <FolderOpen :size="14" aria-hidden="true" />
              {{ t('settings.backups.choose') }}
            </button>
          </div>
        </div>
        <div v-if="!state.reachable" class="row warn" role="alert">
          <div>
            <b>{{ t('settings.backups.unreachable') }}</b>
            <small>{{ t('settings.backups.unreachableHint') }}</small>
          </div>
        </div>
        <p v-if="backups.error === 'inside'" class="err" role="alert">
          {{ t('settings.backups.inside') }}
        </p>

        <div class="row">
          <div>
            <b>{{ t('settings.backups.keep') }}</b>
            <small>{{ t('settings.backups.keepHint') }}</small>
          </div>
          <ShiroSelect
            :value="state.keep"
            data-testid="backups-keep"
            :aria-label="t('settings.backups.keep')"
            @change="backups.set({ keep: Number($event) })"
          >
            <option
              v-for="n in [...new Set([...keepChoices, state.keep])].sort((a, b) => a - b)"
              :key="n"
              :value="n"
            >
              {{ n }}
            </option>
          </ShiroSelect>
        </div>

        <div class="row">
          <div>
            <b>{{ t('settings.backups.every') }}</b>
            <small>{{ t('settings.backups.everyHint') }}</small>
          </div>
          <ShiroSelect
            :value="state.every"
            :aria-label="t('settings.backups.every')"
            @change="backups.set({ every: Number($event) })"
          >
            <option
              v-for="n in [...new Set([...everyChoices, state.every])].sort((a, b) => a - b)"
              :key="n"
              :value="n"
            >
              {{ t('settings.backups.minutes', { n }, n) }}
            </option>
          </ShiroSelect>
        </div>
      </section>
      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('settings.backups.projects') }}</h3>
        <p class="hint">{{ t('settings.backups.restoreHint') }}</p>
        <p v-if="backups.error === 'restore'" class="err" role="alert">
          {{ t('settings.backups.restoreFailed') }}
        </p>
        <p v-else-if="backups.error === 'failed'" class="err" role="alert">
          {{ t('settings.backups.actionFailed') }}
        </p>
        <p v-if="!rows.length" class="hint">{{ t('settings.backups.none') }}</p>

        <div v-for="r in rows" :key="r.key" class="project" data-testid="backup-project">
          <div class="head">
            <Archive :size="16" :stroke-width="1.8" aria-hidden="true" />
            <div class="what">
              <b>{{ r.title }}</b>
              <small v-if="r.status?.error" class="err" data-testid="backup-error">
                {{ t('settings.backups.failed', { when: relative(r.status.errorAt ?? '') }) }}
                {{
                  r.status.error === 'folder'
                    ? t('settings.backups.errors.folder')
                    : t('settings.backups.errors.write', { detail: r.status.detail ?? '' })
                }}
              </small>
              <small v-else-if="r.status?.at" :title="exact(r.status.at)" data-testid="backup-last">
                {{ t('settings.backups.last', { when: relative(r.status.at) }) }}
              </small>
              <small v-else-if="r.id">{{ t('settings.backups.never') }}</small>
              <small v-else>{{ t('settings.backups.gone') }}</small>
            </div>
            <button
              v-if="r.copies.length"
              type="button"
              class="action"
              :aria-expanded="open === r.key"
              @click="open = open === r.key ? null : r.key"
            >
              {{
                open === r.key
                  ? t('settings.backups.hide')
                  : t('settings.backups.copies', { n: r.copies.length }, r.copies.length)
              }}
            </button>
            <button
              v-if="r.id"
              type="button"
              class="action"
              data-testid="backup-now"
              :disabled="!!backups.busy || !state.enabled"
              @click="backups.now(r.id)"
            >
              {{
                backups.busy === 'now' ? t('settings.backups.backingUp') : t('settings.backups.now')
              }}
            </button>
          </div>
          <ul v-if="open === r.key" class="copies">
            <li v-for="c in r.copies" :key="c.file" data-testid="backup-copy">
              <span :title="exact(c.at)">{{ d(new Date(c.at), 'long') }}</span>
              <small>{{ size(c.size) }}</small>
              <button
                type="button"
                class="action"
                :disabled="!!backups.busy"
                @click="restore(c.file, c.at)"
              >
                <RotateCcw :size="14" aria-hidden="true" />
                {{
                  backups.busy === c.file
                    ? t('settings.backups.restoring')
                    : t('settings.backups.restore')
                }}
              </button>
            </li>
          </ul>
        </div>

        <div v-if="backups.canPickFile" class="row">
          <div>
            <b>{{ t('settings.backups.restoreFile') }}</b>
            <small>{{ t('settings.backups.restoreFileHint') }}</small>
          </div>
          <button type="button" class="action" :disabled="!!backups.busy" @click="restoreFile">
            {{ t('settings.backups.restore') }}
          </button>
        </div>
      </section>
      <template v-if="backups.canCloud">
        <section class="shiro-island">
          <h3 class="t-section-title">{{ t('settings.backups.cloud.title') }}</h3>
          <p class="hint">{{ t('settings.backups.cloud.hint') }}</p>

          <p v-if="!backups.signedIn" class="hint">
            {{ t('settings.backups.cloud.signIn') }}
          </p>
          <template v-else>
            <div v-if="backups.cloudOn && backups.cloudLocked" class="row" role="status">
              <div>
                <b>{{ t('settings.backups.cloud.title') }}</b>
                <small>{{ t('secrets.locked') }}</small>
              </div>
              <button type="button" class="action" @click="backups.cloudUnlock()">
                {{ t('secrets.allow') }}
              </button>
            </div>
            <div v-if="backups.cloudOn" class="row" data-testid="cloud-backup-on">
              <div>
                <b>
                  <CloudUpload :size="14" aria-hidden="true" />
                  {{ t('settings.backups.cloud.title') }}
                </b>
                <small v-if="backups.cloudSending">{{ t('settings.backups.cloud.sending') }}</small>
                <small v-else-if="backups.lastSent" :title="exact(backups.lastSent)">
                  {{ t('settings.backups.cloud.lastSent', { when: relative(backups.lastSent) }) }}
                </small>
                <small v-else>{{ t('settings.backups.cloud.notYet') }}</small>
              </div>
              <button type="button" class="action danger" @click="backups.cloudDisable()">
                {{ t('settings.backups.cloud.turnOff') }}
              </button>
            </div>
            <form v-else class="pass" @submit.prevent="turnOn">
              <label>
                {{ t('settings.backups.cloud.passphrase') }}
                <SecretInput
                  v-model="pass"
                  passphrase
                  autocomplete="new-password"
                  data-testid="cloud-passphrase"
                />
              </label>
              <label>
                {{ t('settings.backups.cloud.again') }}
                <SecretInput
                  v-model="again"
                  passphrase
                  autocomplete="new-password"
                  data-testid="cloud-passphrase-again"
                />
              </label>
              <small>{{ t('settings.backups.cloud.warn') }}</small>
              <button type="submit" class="action primary" data-testid="cloud-backup-enable">
                {{ t('settings.backups.cloud.turnOn') }}
              </button>
            </form>
            <p v-if="cloudMessage" class="err" role="alert">{{ cloudMessage }}</p>

            <div class="row">
              <div>
                <b>{{ t('settings.backups.cloud.browse') }}</b>
                <small>{{ t('settings.backups.cloud.browseHint') }}</small>
              </div>
              <form
                v-if="!backups.cloudOn && !backups.cloudList"
                class="inline"
                @submit.prevent="backups.cloudBrowse(unlock)"
              >
                <SecretInput
                  v-model="unlock"
                  passphrase
                  autocomplete="current-password"
                  :aria-label="t('settings.backups.cloud.passphrase')"
                  :placeholder="t('settings.backups.cloud.passphrase')"
                />
                <button type="submit" class="action">
                  {{ t('settings.backups.cloud.unlock') }}
                </button>
              </form>
              <button
                v-else-if="!backups.cloudList"
                type="button"
                class="action"
                data-testid="cloud-backups-show"
                @click="backups.cloudBrowse()"
              >
                {{ t('settings.backups.cloud.show') }}
              </button>
            </div>
            <template v-if="backups.cloudList">
              <p v-if="!backups.cloudList.length" class="hint">
                {{ t('settings.backups.cloud.empty') }}
              </p>
              <ul class="copies">
                <li v-for="c in backups.cloudList" :key="c.id" data-testid="cloud-copy">
                  <span :title="exact(c.createdAt)">
                    <b>{{ c.title ?? t('settings.backups.cloud.unknown') }}</b>
                    {{ d(new Date(c.createdAt), 'long') }}
                  </span>
                  <small>{{ size(c.size) }}</small>
                  <button
                    type="button"
                    class="action"
                    :disabled="!!backups.busy || c.title === null"
                    @click="cloudRestore(c)"
                  >
                    <RotateCcw :size="14" aria-hidden="true" />
                    {{
                      backups.busy === c.id
                        ? t('settings.backups.restoring')
                        : t('settings.backups.restore')
                    }}
                  </button>
                  <button
                    type="button"
                    class="action danger"
                    @click="
                      ask({
                        title: t('confirm.deleteTitle', {
                          name: `${c.title ?? t('settings.backups.cloud.unknown')}, ${d(new Date(c.createdAt), 'long')}`,
                        }),
                        message: t('confirm.backup'),
                        action: t('confirm.delete'),
                        run: () => backups.cloudDelete(c),
                      })
                    "
                  >
                    {{ t('settings.backups.cloud.delete') }}
                  </button>
                </li>
              </ul>
            </template>
          </template>
        </section>
      </template>
    </div>
    <ConfirmDialog
      v-model:open="askOpen"
      :title="asking?.title ?? ''"
      :message="asking?.message"
      :action="asking?.action ?? ''"
      :cancel="asking?.cancel"
      danger
      @confirm="confirmAsk"
    />
  </template>
</template>

<style scoped>
.intro,
.hint {
  margin: -12px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.hint {
  margin: 0;
  font: var(--type-ui-meta);
}
.row b,
.what b {
  display: flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.row small,
.what small,
.pass small,
.copies small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.warn b,
.err,
small.err {
  color: var(--danger);
}
p.err {
  margin: 0;
  font: var(--type-ui-body);
}
code {
  display: block;
  font: 12px/1.5 var(--font-mono);
  color: var(--ink);
  word-break: break-all;
}
.inline {
  display: flex;
  gap: 8px;
  align-items: center;
}
.head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  color: var(--ink-muted);
}
.what {
  flex: 1;
  min-width: 0;
}
.copies {
  margin: 0 0 10px;
  padding: 0;
  list-style: none;
}
.copies li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 0 6px 27px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.copies li span {
  flex: 1;
  min-width: 0;
}
.copies li b {
  font-weight: 500;
  margin-right: 8px;
}
.pass {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
}
.pass label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.pass .action {
  align-self: flex-start;
}
.action:hover:not(:disabled) {
  background: var(--hover);
}
.action:disabled {
  opacity: 0.5;
}
.action.primary {
  background: var(--ink);
  color: var(--on-ink);
}
@media (max-width: 899px) {
  .row,
  .head,
  .copies li {
    flex-wrap: wrap;
  }
}
input,
:deep(.secret input) {
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
</style>
