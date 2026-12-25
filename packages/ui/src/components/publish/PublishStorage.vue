<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useRouter } from 'vue-router'
import { useRelativeTime } from '../../composables/useRelativeTime'
import { useAccountStore } from '../../stores/account'
import { useBackupsStore } from '../../stores/backups'
import { useEncryptionStore } from '../../stores/encryption'
import { usePublishStore } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'
import { useNotebookName } from '../../composables/useNotebookName'

// Publish › Storage: where the project lives. Move to cloud and Download as vault switch where it
// lives; a project is never in both places. Copies of the project (the whole vault as a zip, its
// World and outline as JSON or CSV) are saved from Export, which this page points to. A cloud book
// can be made end-to-end encrypted here, and an encrypted one readable again (docs/sync/e2e.md):
// either way a new book is made and this one goes to Recently deleted.
const { t } = useI18n()
const notebookName = useNotebookName()
const backend = useBackend()
const workspace = useWorkspaceStore()
const account = useAccountStore()
const router = useRouter()
const backups = useBackupsStore()
const publish = usePublishStore()
const relative = useRelativeTime()
/** The open project's last automatic backup, when this platform makes them. */
const backup = computed(() =>
  backups.available && !inCloud.value && workspace.currentId
    ? { on: backups.state?.enabled ?? true, status: backups.state?.status[workspace.currentId] }
    : null,
)
const inCloud = computed(() => workspace.current?.storage === 'cloud')
/** A project shared with this writer stays in its owner's cloud. */
const sharedBy = computed(() => workspace.current?.sharedBy)
const encryption = useEncryptionStore()
/** The open book is end-to-end encrypted. */
const sealed = computed(() => !!workspace.current?.e2e)
/**
 * What waits for the writer to confirm: Move to cloud or Download as vault, encrypting the book,
 * or removing its encryption.
 */
const confirming = ref<false | 'move' | 'encrypt' | 'decrypt' | 'rekey'>(false)
/** Move to cloud makes the cloud copy encrypted. */
const moveSealed = ref(false)
const moving = ref(false)
const moveError = ref(false)
const moveWhy = ref('')

async function move() {
  const what = confirming.value
  if (!what) return
  moving.value = true
  moveError.value = false
  try {
    const id =
      what === 'move'
        ? inCloud.value
          ? await account.downloadVault()
          : await account.moveToCloud(moveSealed.value && encryption.available)
        : what === 'rekey'
          ? await encryption.rekey()
          : await encryption.convert(what === 'encrypt')
    // The writer backed out of unlocking: the question stays, to try again or cancel.
    if (!id && (what !== 'move' || (moveSealed.value && !inCloud.value))) return
    confirming.value = false
    if (id)
      await router.replace({
        name: 'lens',
        params: { projectId: id, lens: 'publish' },
        query: { section: 'storage' },
      })
  } catch (e) {
    moveError.value = true
    moveWhy.value = e instanceof Error ? e.message : String(e)
  } finally {
    moving.value = false
  }
}
const bookTitle = computed(() => workspace.vault?.project.title ?? '')
const where = computed(() =>
  workspace.currentId ? backend.location?.(workspace.currentId) : undefined,
)

/** Copies of the project are saved from Export, beside the editions. */
function openCopies() {
  publish.copy = 'zip'
  void router.replace({ query: { section: 'export' } })
}
</script>

<template>
  <section class="pub" :aria-label="t('publish.sections.storage')">
    <div class="shiro-islands">
      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('publish.storage.where') }}</h3>
        <div class="row">
          <div class="what">
            <b>{{
              sealed
                ? t('encryption.storage.sealed')
                : inCloud
                  ? t('publish.storage.cloud')
                  : where
                    ? t('publish.storage.local')
                    : t('publish.storage.browser')
            }}</b>
            <small class="path" data-testid="storage-location">{{
              sealed
                ? t('encryption.storage.sealedHere')
                : inCloud
                  ? t('publish.storage.cloudHere')
                  : (where ?? t('publish.storage.browserHint'))
            }}</small>
          </div>
        </div>
        <div v-if="backup" class="row" data-testid="storage-backup">
          <div class="what">
            <b>{{ t('publish.storage.backup') }}</b>
            <small v-if="!backup.on">{{ t('publish.storage.backupOff') }}</small>
            <small v-else-if="backup.status?.error" class="err">{{
              t('publish.storage.backupFailed')
            }}</small>
            <small v-else-if="backup.status?.at">{{
              t('publish.storage.backupLast', { when: relative(backup.status.at) })
            }}</small>
            <small v-else>{{ t('publish.storage.backupNever') }}</small>
          </div>
          <button
            type="button"
            class="shiro-button"
            @click="
              router.push({
                name: 'settings',
                params: { section: 'backups' },
                query: { from: workspace.currentId },
              })
            "
          >
            {{ t('publish.storage.backupSettings') }}
          </button>
        </div>
        <div v-if="sharedBy !== undefined" class="row" data-testid="storage-shared">
          <div class="what">
            <b>{{ t('publish.storage.shared', { name: sharedBy }) }}</b>
            <small>{{ t('publish.storage.sharedHint') }}</small>
          </div>
        </div>
        <div v-else class="row">
          <div class="what">
            <b>{{ inCloud ? t('publish.storage.download') : t('publish.storage.cloud') }}</b>
            <small>{{
              inCloud
                ? t('publish.storage.downloadHint')
                : account.account
                  ? t('publish.storage.moveHint')
                  : t('publish.storage.cloudHint')
            }}</small>
          </div>
          <button
            v-if="!account.account"
            type="button"
            class="shiro-button"
            @click="router.push({ name: 'settings', params: { section: 'profile' } })"
          >
            {{ t('publish.storage.signIn') }}
          </button>
          <button
            v-else-if="!confirming"
            type="button"
            class="shiro-button"
            data-testid="storage-move"
            :disabled="account.offlineMode"
            @click="confirming = 'move'"
          >
            {{ inCloud ? t('publish.storage.download') : t('publish.storage.move') }}
          </button>
        </div>
        <div
          v-if="inCloud && sharedBy === undefined && encryption.available"
          class="row"
          data-testid="storage-encryption"
        >
          <div class="what">
            <b>{{ sealed ? t('encryption.storage.remove') : t('encryption.storage.encrypt') }}</b>
            <small>{{
              sealed ? t('encryption.storage.removeHint') : t('encryption.storage.encryptHint')
            }}</small>
          </div>
          <button
            v-if="!confirming"
            type="button"
            class="shiro-button"
            data-testid="storage-convert"
            :disabled="account.offlineMode"
            @click="confirming = sealed ? 'decrypt' : 'encrypt'"
          >
            {{
              sealed ? t('encryption.storage.removeButton') : t('encryption.storage.encryptButton')
            }}
          </button>
        </div>
        <div
          v-if="inCloud && sharedBy === undefined && sealed"
          class="row"
          data-testid="storage-rekey-row"
        >
          <div class="what">
            <b>{{ t('encryption.storage.rekey') }}</b>
            <small>{{ t('encryption.storage.rekeyHint') }}</small>
          </div>
          <button
            v-if="!confirming"
            type="button"
            class="shiro-button"
            data-testid="storage-rekey"
            :disabled="account.offlineMode"
            @click="confirming = 'rekey'"
          >
            {{ t('encryption.storage.rekeyButton') }}
          </button>
        </div>
        <div
          v-if="confirming"
          class="row confirm"
          role="alertdialog"
          :aria-label="t('publish.storage.move')"
        >
          <div class="what">
            <b>{{
              confirming === 'encrypt'
                ? t('encryption.storage.confirmEncrypt', { title: bookTitle })
                : confirming === 'rekey'
                  ? t('encryption.storage.confirmRekey', { title: bookTitle })
                  : confirming === 'decrypt'
                    ? t('encryption.storage.confirmRemove', { title: bookTitle })
                    : inCloud
                      ? t('publish.storage.confirmDownload')
                      : t('publish.storage.confirmMove')
            }}</b>
            <small>{{
              confirming === 'encrypt'
                ? t('encryption.storage.confirmEncryptHint')
                : confirming === 'rekey'
                  ? t('encryption.storage.confirmRekeyHint')
                  : confirming === 'decrypt'
                    ? t('encryption.storage.confirmRemoveHint')
                    : inCloud
                      ? t('publish.storage.confirmDownloadHint')
                      : t('publish.storage.confirmMoveHint')
            }}</small>
            <label
              v-if="confirming === 'move' && !inCloud && encryption.available"
              class="sealed-pick"
            >
              <input v-model="moveSealed" type="checkbox" data-testid="storage-move-sealed" />
              <span>
                {{ t('encryption.storage.moveSealed') }}
                <button type="button" class="link" @click.prevent="encryption.ask('about')">
                  {{ t('encryption.place.what') }}
                </button>
              </span>
            </label>
            <small v-if="moveError" class="err" role="alert">{{
              confirming === 'move'
                ? t('publish.storage.moveFailed')
                : t('encryption.storage.failed', { error: moveWhy })
            }}</small>
          </div>
          <button type="button" class="shiro-button" :disabled="moving" @click="confirming = false">
            {{ t('publish.storage.cancel') }}
          </button>
          <button
            type="button"
            class="shiro-button primary"
            :disabled="moving"
            data-testid="storage-confirm"
            @click="move"
          >
            {{
              confirming === 'encrypt'
                ? moving
                  ? t('encryption.storage.encrypting')
                  : t('encryption.storage.encryptAction')
                : confirming === 'rekey'
                  ? moving
                    ? t('encryption.storage.rekeying')
                    : t('encryption.storage.rekeyAction')
                  : confirming === 'decrypt'
                    ? moving
                      ? t('encryption.storage.removing')
                      : t('encryption.storage.removeAction')
                    : moving
                      ? t('publish.storage.moving')
                      : inCloud
                        ? t('publish.storage.download')
                        : t('publish.storage.move')
            }}
          </button>
        </div>
      </section>

      <section class="shiro-island">
        <div class="row" data-testid="storage-copies">
          <div class="what">
            <b>{{ t('publish.storage.copies') }}</b>
            <small>{{ t('publish.storage.copiesHint', { notebook: notebookName }) }}</small>
          </div>
          <button type="button" class="shiro-button" @click="openCopies">
            {{ t('publish.storage.openCopies') }}
          </button>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped src="./publish.css"></style>
<style scoped>
.path {
  font-family: var(--font-mono);
  word-break: break-all;
}
.confirm {
  gap: 8px;
}
.err {
  color: var(--danger);
}
.sealed-pick {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-top: 6px;
  font: var(--type-ui-meta);
  color: var(--ink);
}
.link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ink-muted);
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
</style>
